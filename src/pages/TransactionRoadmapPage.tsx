import React, { useState, useEffect } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Calendar,
  Bed,
  Bath,
  Ruler,
  CheckCircle2,
  Inbox,
  Sparkles,
  X,
  Target,
  DollarSign,
  Clock,
  Users,
  FileText,
  CalendarDays,
  ClipboardCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ContactPanel } from "@/components/marketplace-deals/ContactPanel";
import { BuyersPanel } from "@/components/marketplace-deals/BuyersPanel";
import { toast } from "sonner";
import { addDays, format } from "date-fns";
import { 
  TransactionStageId, 
  CriticalDate, 
  DEFAULT_CRITICAL_DATES,
  DocumentItem,
  DEFAULT_DOCUMENTS,
  Stakeholder,
} from "@/lib/transaction-stages";
import { TCPipelineProgress } from "@/components/transactions/TCPipelineProgress";
import { TCCriticalDates } from "@/components/transactions/TCCriticalDates";
import { TCAIBuyerMatching } from "@/components/transactions/TCAIBuyerMatching";
import { TCStakeholders } from "@/components/transactions/TCStakeholders";
import { TCDocumentChecklist } from "@/components/transactions/TCDocumentChecklist";
import { TransactionRoadmapChecklist } from "@/components/transactions/TransactionRoadmapChecklist";
import { useTransaction, type Transaction } from "@/hooks/useTransactions";

export default function TransactionRoadmapPage() {
  const { id } = useParams();
  const { data: transaction, isLoading } = useTransaction(id);
  if (isLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center min-h-[50vh] text-muted-foreground">Loading transaction…</div>
      </AppLayout>
    );
  }
  if (!transaction) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center min-h-[50vh]">
          <p className="text-muted-foreground">Transaction not found</p>
        </div>
      </AppLayout>
    );
  }
  return <TransactionRoadmapContent key={transaction.propertyId} transaction={transaction} />;
}

function TransactionRoadmapContent({ transaction }: { transaction: Transaction }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [showNewTransactionBanner, setShowNewTransactionBanner] = useState(false);
  const [currentStage, setCurrentStage] = useState<TransactionStageId>("contract_signed");

  // Check if this is a new transaction from offer flow
  const newTransactionState = location.state as {
    newTransaction?: boolean;
    offerAmount?: number;
    offerPercentage?: number;
    autoFollowUp?: boolean;
    followUpDays?: number;
  } | null;


  // Initialize critical dates
  const [criticalDates, setCriticalDates] = useState<CriticalDate[]>(() => {
    const contractDate = transaction?.contractDate || new Date();
    return DEFAULT_CRITICAL_DATES.map((d, i) => ({
      ...d,
      id: `date-${i}`,
      date: d.daysFromContract !== undefined 
        ? addDays(contractDate, d.daysFromContract)
        : null,
      isCompleted: false,
    }));
  });

  // Initialize documents
  const [documents, setDocuments] = useState<DocumentItem[]>(() => 
    DEFAULT_DOCUMENTS.map((d, i) => ({
      ...d,
      id: `doc-${i}`,
      isUploaded: false,
    }))
  );

  // Initialize stakeholders
  const [stakeholders, setStakeholders] = useState<Stakeholder[]>(() => [
    {
      id: "s1",
      type: "seller",
      name: transaction?.seller?.name || "Unknown Seller",
      email: transaction?.seller?.email,
      phone: transaction?.seller?.phone,
      role: "Property Seller",
      isConfirmed: true,
    },
    {
      id: "s2",
      type: "seller_agent",
      name: transaction?.seller?.brokerage ? `Agent at ${transaction.seller.brokerage}` : "Seller's Agent",
      company: transaction?.seller?.brokerage,
      role: "Seller Representative",
      isConfirmed: Boolean(transaction?.seller),
    },
    {
      id: "s3",
      type: "title_company",
      name: "Title Company",
      role: "Title & Escrow",
      isConfirmed: false,
    },
    {
      id: "s4",
      type: "inspector",
      name: "Inspector",
      role: "Property Inspector",
      isConfirmed: false,
    },
  ]);

  useEffect(() => {
    if (newTransactionState?.newTransaction) {
      setShowNewTransactionBanner(true);
      window.history.replaceState({}, document.title);
    }
  }, [newTransactionState]);

  useEffect(() => {
    if (transaction) {
      setCurrentStage(transaction.stage);
    }
  }, [transaction]);

  if (!transaction) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center min-h-[50vh]">
          <p className="text-muted-foreground">Transaction not found</p>
        </div>
      </AppLayout>
    );
  }

  const sellerContact = transaction.seller ? {
    name: transaction.seller.name,
    type: "agent" as const,
    phone: transaction.seller.phone,
    email: transaction.seller.email,
    brokerage: transaction.seller.brokerage,
  } : null;

  const propertyImages = transaction.photos;

  const formatCurrency = (amount: number | null) => {
    if (amount == null) return "—";
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const handleUpdateCriticalDate = (dateId: string, updates: Partial<CriticalDate>) => {
    setCriticalDates(prev => 
      prev.map(d => d.id === dateId ? { ...d, ...updates } : d)
    );
  };

  const handleUpdateDocument = (docId: string, updates: Partial<DocumentItem>) => {
    setDocuments(prev =>
      prev.map(d => d.id === docId ? { ...d, ...updates } : d)
    );
  };

  const handleUpdateStakeholder = (id: string, updates: Partial<Stakeholder>) => {
    setStakeholders(prev =>
      prev.map(s => s.id === id ? { ...s, ...updates } : s)
    );
  };

  const handleAddStakeholder = (stakeholder: Omit<Stakeholder, "id">) => {
    setStakeholders(prev => [...prev, { ...stakeholder, id: `s-${Date.now()}` }]);
  };

  const nextImage = () => {
    setCurrentImageIndex((prev) => (prev + 1) % propertyImages.length);
  };

  const prevImage = () => {
    setCurrentImageIndex((prev) => (prev - 1 + propertyImages.length) % propertyImages.length);
  };

  return (
    <AppLayout fullWidth>
      <div className="min-h-full flex flex-col bg-background">
        {/* Header */}
        <div className="flex-shrink-0 border-b border-border bg-card px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate("/transactions")}
                className="gap-2"
              >
                <ArrowLeft className="h-4 w-4" />
                Back To Transactions
              </Button>
              <div className="h-6 w-px bg-border" />
              <div>
                <h1 className="text-lg font-semibold">{transaction.address}</h1>
                <p className="text-sm text-muted-foreground">
                  {transaction.city}, {transaction.state} {transaction.zip}
                </p>
              </div>
            </div>
            <Badge className="bg-primary/10 text-primary border-primary/20">
              Under Contract
            </Badge>
          </div>
        </div>

        {/* Pipeline Progress */}
        <div className="flex-shrink-0 border-b border-border bg-card px-6 py-3">
          <TCPipelineProgress 
            currentStage={currentStage}
            onStageClick={setCurrentStage}
          />
        </div>

        {/* New Transaction Banner */}
        {showNewTransactionBanner && (
          <div className="bg-success/10 border-b border-success/20 px-6 py-3">
            <div className="flex items-start gap-3 max-w-4xl mx-auto">
              <CheckCircle2 className="h-5 w-5 text-success flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <h3 className="font-semibold text-success">Transaction Created Successfully!</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Your offer has been accepted and this deal is now under contract. 
                  Track deadlines, market to buyers, and coordinate closing right here.
                </p>
                <div className="flex items-center gap-4 mt-2 text-sm">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Inbox className="h-4 w-4" />
                    All communications route to Inbox
                  </span>
                  {newTransactionState?.autoFollowUp && (
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Sparkles className="h-4 w-4" />
                      AI buyer matching active
                    </span>
                  )}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground hover:text-foreground"
                onClick={() => setShowNewTransactionBanner(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* Split Content */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Side - Property Details */}
          <div className="w-[400px] flex-shrink-0 border-r border-border bg-card flex flex-col">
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
                    <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5">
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
                </Card>

                {/* Property Info */}
                <Card className="p-4">
                  <div className="space-y-4">
                    <div className="grid grid-cols-4 gap-3">
                      <div className="text-center">
                        <div className="flex items-center justify-center text-muted-foreground mb-1">
                          <Bed className="h-4 w-4" />
                        </div>
                        <p className="font-semibold">{transaction.beds}</p>
                        <p className="text-xs text-muted-foreground">Beds</p>
                      </div>
                      <div className="text-center">
                        <div className="flex items-center justify-center text-muted-foreground mb-1">
                          <Bath className="h-4 w-4" />
                        </div>
                        <p className="font-semibold">{transaction.baths}</p>
                        <p className="text-xs text-muted-foreground">Baths</p>
                      </div>
                      <div className="text-center">
                        <div className="flex items-center justify-center text-muted-foreground mb-1">
                          <Ruler className="h-4 w-4" />
                        </div>
                        <p className="font-semibold">{transaction.sqft.toLocaleString()}</p>
                        <p className="text-xs text-muted-foreground">Sq Ft</p>
                      </div>
                      <div className="text-center">
                        <div className="flex items-center justify-center text-muted-foreground mb-1">
                          <Calendar className="h-4 w-4" />
                        </div>
                        <p className="font-semibold">{transaction.yearBuilt}</p>
                        <p className="text-xs text-muted-foreground">Built</p>
                      </div>
                    </div>
                  </div>
                </Card>

                {/* Deal Summary */}
                <Card className="p-4">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="p-1.5 rounded-full bg-primary/10">
                      <DollarSign className="h-4 w-4 text-primary" />
                    </div>
                    <h3 className="font-semibold">Deal Summary</h3>
                  </div>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">ARV</span>
                      <span className="font-medium">{formatCurrency(transaction.arv)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Contract Price</span>
                      <span className="font-bold text-lg">{formatCurrency(transaction.contractPrice)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">% of ARV</span>
                      <span className="font-medium text-primary">
                        {transaction.contractPrice && transaction.arv ? `${Math.round((transaction.contractPrice / transaction.arv) * 100)}%` : "—"}
                      </span>
                    </div>
                    <div className="pt-3 border-t">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Assignment Fee</span>
                        <span className="font-bold text-lg text-success">
                          {formatCurrency(transaction.assignmentFee)}
                        </span>
                      </div>
                    </div>
                  </div>
                </Card>

                {/* Contact Panel */}
                {sellerContact && (
                  <ContactPanel
                    contact={sellerContact}
                    propertyAddress={transaction.address}
                    propertyPrice={transaction.contractPrice}
                  />
                )}

                {/* Buyers Panel */}
                <BuyersPanel
                  viewMode="flip"
                  propertyAddress={transaction.address}
                />
              </div>
            </ScrollArea>
          </div>

          {/* Right Side - Transaction Coordinator Tools */}
          <div className="flex-1 bg-muted/30 overflow-hidden flex flex-col">
            <Tabs defaultValue="roadmap" className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-shrink-0 border-b bg-card px-6 pt-4">
                <TabsList className="w-full justify-start gap-1 bg-transparent p-0 h-auto flex-wrap">
                  <TabsTrigger 
                    value="roadmap" 
                    className="gap-2 data-[state=active]:bg-primary/10 data-[state=active]:text-primary rounded-lg px-4 py-2"
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    Roadmap
                  </TabsTrigger>
                  <TabsTrigger 
                    value="buyers" 
                    className="gap-2 data-[state=active]:bg-primary/10 data-[state=active]:text-primary rounded-lg px-4 py-2"
                  >
                    <Sparkles className="h-4 w-4" />
                    Buyer Matching
                  </TabsTrigger>
                  <TabsTrigger 
                    value="dates" 
                    className="gap-2 data-[state=active]:bg-primary/10 data-[state=active]:text-primary rounded-lg px-4 py-2"
                  >
                    <CalendarDays className="h-4 w-4" />
                    Critical Dates
                  </TabsTrigger>
                  <TabsTrigger 
                    value="stakeholders" 
                    className="gap-2 data-[state=active]:bg-primary/10 data-[state=active]:text-primary rounded-lg px-4 py-2"
                  >
                    <Users className="h-4 w-4" />
                    Stakeholders
                  </TabsTrigger>
                  <TabsTrigger 
                    value="documents" 
                    className="gap-2 data-[state=active]:bg-primary/10 data-[state=active]:text-primary rounded-lg px-4 py-2"
                  >
                    <FileText className="h-4 w-4" />
                    Documents
                  </TabsTrigger>
                </TabsList>
              </div>
              
              <ScrollArea className="flex-1">
                <div className="p-6">
                  <TabsContent value="roadmap" className="mt-0">
                    <TransactionRoadmapChecklist
                      dealId={transaction.id}
                      contractDate={transaction.contractDate}
                      dealSummary={{
                        address: `${transaction.address}, ${transaction.city}, ${transaction.state}`,
                        purchasePrice: transaction.contractPrice,
                        arv: transaction.arv,
                        projectedProfit: transaction.assignmentFee,
                      }}
                    />
                  </TabsContent>

                  <TabsContent value="buyers" className="mt-0">
                    <TCAIBuyerMatching
                      propertyAddress={transaction.address}
                      askingPrice={transaction.contractPrice != null ? transaction.contractPrice + (transaction.assignmentFee || 0) : null}
                      arv={transaction.arv}
                      propertyType={transaction.propertyType}
                      zip={transaction.zip}
                      market={`${transaction.city}, ${transaction.state}`}
                    />
                  </TabsContent>
                  
                  <TabsContent value="dates" className="mt-0">
                    <TCCriticalDates
                      contractDate={transaction.contractDate}
                      criticalDates={criticalDates}
                      onUpdateDate={handleUpdateCriticalDate}
                    />
                  </TabsContent>
                  
                  <TabsContent value="stakeholders" className="mt-0">
                    <TCStakeholders
                      stakeholders={stakeholders}
                      onUpdateStakeholder={handleUpdateStakeholder}
                      onAddStakeholder={handleAddStakeholder}
                    />
                  </TabsContent>
                  
                  <TabsContent value="documents" className="mt-0">
                    <TCDocumentChecklist
                      documents={documents}
                      onUpdateDocument={handleUpdateDocument}
                    />
                  </TabsContent>
                </div>
              </ScrollArea>
            </Tabs>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
