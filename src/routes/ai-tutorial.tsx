import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBudget } from "@/lib/budget-store";
import { t } from "@/lib/i18n";
import {
  Sparkles,
  Key,
  Search,
  ShieldCheck,
  Zap,
  Volume2,
  Lock,
  ArrowRight,
  HelpCircle,
  CheckCircle2,
  Cpu,
  Receipt,
  FileSpreadsheet,
  MessageSquare,
  TrendingUp,
  ExternalLink,
  ChevronRight,
  BookOpen,
  Sliders,
  ShieldAlert,
} from "lucide-react";

export const Route = createFileRoute("/ai-tutorial")({
  head: () => ({
    meta: [
      { title: "AI Setup Tutorial — Pacific Budget" },
      {
        name: "description",
        content: "A complete step-by-step guide for beginners on how to set up and configure AI features in Pacific Budget from scratch.",
      },
    ],
  }),
  component: AiTutorialPage,
});

function AiTutorialPage() {
  const navigate = useNavigate();
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const [activeStep, setActiveStep] = useState("overview");

  return (
    <div className="min-h-full pb-16 space-y-6 w-full max-w-5xl mx-auto px-3 sm:px-6 overflow-x-hidden">
      {/* ── Top Header Banner ── */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary/90 via-primary to-indigo-900 p-6 sm:p-8 text-primary-foreground shadow-xl">
        <div className="relative z-10 space-y-3">
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="bg-white/20 text-white backdrop-blur text-xs font-semibold px-3 py-1">
              <BookOpen className="h-3.5 w-3.5 mr-1" /> {t("tutorial.badgeWalkthrough", appLanguage)}
            </Badge>
            <Badge variant="outline" className="border-white/30 text-white text-xs">
              {t("tutorial.badgeNoTech", appLanguage)}
            </Badge>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
            {t("tutorial.title", appLanguage)}
          </h1>
          <p className="text-sm sm:text-base text-primary-foreground/90 max-w-2xl leading-relaxed">
            {t("tutorial.subtitle", appLanguage)}
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <Button
              onClick={() => navigate({ to: "/settings", search: { tab: "ai" } as any })}
              className="bg-white text-primary hover:bg-white/90 font-bold gap-2 shadow-md text-xs sm:text-sm"
            >
              <Sliders className="h-4 w-4" /> {t("nav.settings", appLanguage)}
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate({ to: "/" })}
              className="border-white/40 text-white hover:bg-white/10 text-xs sm:text-sm"
            >
              {t("nav.dashboard", appLanguage)}
            </Button>
          </div>
        </div>
        {/* Background decorative glow */}
        <div className="absolute -right-12 -bottom-12 w-64 h-64 bg-white/10 rounded-full blur-3xl pointer-events-none" />
      </div>

      {/* ── Main Tutorial Tabs ── */}
      <Tabs value={activeStep} onValueChange={setActiveStep} className="space-y-6">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 h-auto p-1.5 bg-muted/60 rounded-2xl gap-1">
          <TabsTrigger value="overview" className="text-xs py-2.5 rounded-xl font-semibold gap-1.5">
            <Cpu className="h-4 w-4" /> {t("tutorial.tab1", appLanguage)}
          </TabsTrigger>
          <TabsTrigger value="get-keys" className="text-xs py-2.5 rounded-xl font-semibold gap-1.5">
            <Key className="h-4 w-4" /> {t("tutorial.tab2", appLanguage)}
          </TabsTrigger>
          <TabsTrigger value="explain-options" className="text-xs py-2.5 rounded-xl font-semibold gap-1.5">
            <Sliders className="h-4 w-4" /> {t("tutorial.tab3", appLanguage)}
          </TabsTrigger>
          <TabsTrigger value="step-by-step" className="text-xs py-2.5 rounded-xl font-semibold gap-1.5">
            <CheckCircle2 className="h-4 w-4" /> {t("tutorial.tab4", appLanguage)}
          </TabsTrigger>
        </TabsList>

        {/* ─────────────────────────────────────────────────────────────
            TAB 1: WHAT IS AI & API KEY (LAYMAN EXPLANATION)
           ───────────────────────────────────────────────────────────── */}
        <TabsContent value="overview" className="space-y-6 focus-visible:outline-none">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <Key className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-foreground">{t("tutorial.whatIsApiKey", appLanguage)}</h3>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {t("tutorial.apiKeyAnalogy", appLanguage)}
              </p>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {t("tutorial.apiKeyPurpose", appLanguage)}
              </p>
              <div className="rounded-xl bg-muted/50 p-4 space-y-2 border border-border/50">
                <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" /> {t("tutorial.whyUseOwnKey", appLanguage)}
                </p>
                <ul className="text-xs text-muted-foreground space-y-1.5 list-disc pl-4">
                  <li><strong>{t("tutorial.privacyTitle", appLanguage)}</strong> {t("tutorial.privacyDesc", appLanguage)}</li>
                  <li><strong>{t("tutorial.noMarkupTitle", appLanguage)}</strong> {t("tutorial.noMarkupDesc", appLanguage)}</li>
                  <li><strong>{t("tutorial.controlTitle", appLanguage)}</strong> {t("tutorial.controlDesc", appLanguage)}</li>
                </ul>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="h-10 w-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                <Sparkles className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-foreground">{t("tutorial.whatCanAiDo", appLanguage)}</h3>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {t("tutorial.onceConfigured", appLanguage)}
              </p>
              <div className="space-y-3">
                <div className="flex items-start gap-3 p-3 rounded-xl bg-muted/40 border border-border/40">
                  <Receipt className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-foreground">{t("tutorial.featureReceipts", appLanguage)}</p>
                    <p className="text-[11px] text-muted-foreground">{t("tutorial.featureReceiptsDesc", appLanguage)}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-xl bg-muted/40 border border-border/40">
                  <FileSpreadsheet className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-foreground">{t("tutorial.featureStatement", appLanguage)}</p>
                    <p className="text-[11px] text-muted-foreground">{t("tutorial.featureStatementDesc", appLanguage)}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-xl bg-muted/40 border border-border/40">
                  <MessageSquare className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-foreground">{t("tutorial.featureAdvisor", appLanguage)}</p>
                    <p className="text-[11px] text-muted-foreground">{t("tutorial.featureAdvisorDesc", appLanguage)}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ─────────────────────────────────────────────────────────────
            TAB 2: HOW TO GET AN API KEY (GOOGLE SEARCH METHOD)
           ───────────────────────────────────────────────────────────── */}
        <TabsContent value="get-keys" className="space-y-6 focus-visible:outline-none">
          <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                <Search className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-foreground">{t("tutorial.howToFindKey", appLanguage)}</h3>
                <p className="text-xs text-muted-foreground">{t("tutorial.searchGoogle", appLanguage)}</p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-900 dark:text-amber-200">
              💡 {t("tutorial.tipBeginners", appLanguage)}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {/* Provider 1: Gemini */}
              <div className="rounded-xl border border-border p-4 space-y-3 bg-muted/20">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-foreground flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-blue-500" /> Google Gemini
                  </span>
                  <Badge variant="secondary" className="text-[10px] bg-blue-500/10 text-blue-600">{t("tutorial.recommendedFree", appLanguage)}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">Fast, smart, and often completely free for personal use.</p>
                <div className="space-y-1.5 text-xs bg-card p-2.5 rounded-lg border border-border/50">
                  <p className="font-semibold text-[11px] text-foreground">{t("tutorial.howToGet", appLanguage)}</p>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px] text-muted-foreground">
                    <li>Google search: <strong>"Google AI Studio API Key"</strong></li>
                    <li>Sign in with your Google account.</li>
                    <li>Click <strong>"Get API Key"</strong> → <strong>"Create API Key"</strong>.</li>
                    <li>Copy the string starting with <code className="bg-muted px-1 rounded font-mono">AIzaSy...</code></li>
                  </ol>
                </div>
              </div>

              {/* Provider 2: OpenAI */}
              <div className="rounded-xl border border-border p-4 space-y-3 bg-muted/20">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-foreground flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> OpenAI (ChatGPT)
                  </span>
                  <Badge variant="secondary" className="text-[10px]">{t("tutorial.popular", appLanguage)}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">The industry standard powered by GPT-4o models.</p>
                <div className="space-y-1.5 text-xs bg-card p-2.5 rounded-lg border border-border/50">
                  <p className="font-semibold text-[11px] text-foreground">{t("tutorial.howToGet", appLanguage)}</p>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px] text-muted-foreground">
                    <li>Google search: <strong>"OpenAI API Keys Platform"</strong></li>
                    <li>Log in or create an OpenAI account.</li>
                    <li>Click <strong>"Create new secret key"</strong>.</li>
                    <li>Copy the string starting with <code className="bg-muted px-1 rounded font-mono">sk-proj-...</code></li>
                  </ol>
                </div>
              </div>

              {/* Provider 3: Anthropic */}
              <div className="rounded-xl border border-border p-4 space-y-3 bg-muted/20">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-foreground flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Anthropic (Claude)
                  </span>
                  <Badge variant="secondary" className="text-[10px]">{t("tutorial.smart", appLanguage)}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">Renowned for deep analytical reasoning and accuracy.</p>
                <div className="space-y-1.5 text-xs bg-card p-2.5 rounded-lg border border-border/50">
                  <p className="font-semibold text-[11px] text-foreground">{t("tutorial.howToGet", appLanguage)}</p>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px] text-muted-foreground">
                    <li>Google search: <strong>"Anthropic Console API Key"</strong></li>
                    <li>Sign up for Anthropic Console.</li>
                    <li>Go to <strong>API Keys</strong> → Create key.</li>
                    <li>Copy key starting with <code className="bg-muted px-1 rounded font-mono">sk-ant-...</code></li>
                  </ol>
                </div>
              </div>

              {/* Provider 4: Grok */}
              <div className="rounded-xl border border-border p-4 space-y-3 bg-muted/20">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-foreground flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-purple-500" /> xAI (Grok)
                  </span>
                  <Badge variant="secondary" className="text-[10px]">{t("tutorial.fast", appLanguage)}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">Powered by x.ai for conversational queries.</p>
                <div className="space-y-1.5 text-xs bg-card p-2.5 rounded-lg border border-border/50">
                  <p className="font-semibold text-[11px] text-foreground">{t("tutorial.howToGet", appLanguage)}</p>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px] text-muted-foreground">
                    <li>Google search: <strong>"xAI Console API Key"</strong></li>
                    <li>Sign in with your xAI account.</li>
                    <li>Create an API key in your console dashboard.</li>
                    <li>Copy key starting with <code className="bg-muted px-1 rounded font-mono">xai-...</code></li>
                  </ol>
                </div>
              </div>

              {/* Provider 5: Groq */}
              <div className="rounded-xl border border-border p-4 space-y-3 bg-muted/20">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-foreground flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Groq (Llama)
                  </span>
                  <Badge variant="secondary" className="text-[10px]">{t("tutorial.ultraFast", appLanguage)}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">Instantaneous responses powered by open-weights models.</p>
                <div className="space-y-1.5 text-xs bg-card p-2.5 rounded-lg border border-border/50">
                  <p className="font-semibold text-[11px] text-foreground">{t("tutorial.howToGet", appLanguage)}</p>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px] text-muted-foreground">
                    <li>Google search: <strong>"Groq Console API Keys"</strong></li>
                    <li>Log in to Groq cloud portal.</li>
                    <li>Click <strong>"API Keys"</strong> → <strong>"Create API Key"</strong>.</li>
                    <li>Copy key starting with <code className="bg-muted px-1 rounded font-mono">gsk_...</code></li>
                  </ol>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ─────────────────────────────────────────────────────────────
            TAB 3: EXPLAINING WHAT EVERY OPTION MEANT IN PLAIN ENGLISH
           ───────────────────────────────────────────────────────────── */}
        <TabsContent value="explain-options" className="space-y-6 focus-visible:outline-none">
          <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-6">
            <div>
              <h3 className="text-lg font-bold text-foreground">{t("tutorial.detailedOptions", appLanguage)}</h3>
              <p className="text-xs text-muted-foreground">{t("tutorial.optionsSub", appLanguage)}</p>
            </div>

            <div className="grid gap-4">
              {/* Option 1: AI Provider */}
              <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
                <div className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-primary" />
                  <span className="font-bold text-sm text-foreground">{t("tutorial.opt1Title", appLanguage)}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("tutorial.opt1Meaning", appLanguage)}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("tutorial.opt1Auto", appLanguage)}
                </p>
              </div>

              {/* Option 2: AI Model */}
              <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-500" />
                  <span className="font-bold text-sm text-foreground">{t("tutorial.opt2Title", appLanguage)}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("tutorial.opt2Meaning", appLanguage)}
                </p>
                <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-4">
                  <li>{t("tutorial.opt2Fast", appLanguage)}</li>
                  <li>{t("tutorial.opt2Smart", appLanguage)}</li>
                </ul>
              </div>

              {/* Option 3: Receipt & Statement Parsing Modes */}
              <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
                <div className="flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-emerald-500" />
                  <span className="font-bold text-sm text-foreground">{t("tutorial.opt3Title", appLanguage)}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("tutorial.opt3Meaning", appLanguage)}
                </p>
                <div className="grid sm:grid-cols-2 gap-2 text-xs pt-1">
                  <div className="p-2.5 rounded-lg bg-card border border-border/50">
                    <span className="font-bold text-foreground block mb-0.5">❌ {t("ai.modeOff", appLanguage)}</span>
                    <span className="text-muted-foreground">{t("tutorial.opt3Off", appLanguage)}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-card border border-border/50">
                    <span className="font-bold text-foreground block mb-0.5">📱 {t("ai.modeLocal", appLanguage)}</span>
                    <span className="text-muted-foreground">{t("tutorial.opt3Local", appLanguage)}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-card border border-primary/40 bg-primary/5">
                    <span className="font-bold text-primary block mb-0.5">⚡ {t("ai.modeHybrid", appLanguage)}</span>
                    <span className="text-muted-foreground">{t("tutorial.opt3Hybrid", appLanguage)}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-card border border-border/50">
                    <span className="font-bold text-foreground block mb-0.5">🤖 {t("ai.modeAlways", appLanguage)}</span>
                    <span className="text-muted-foreground">{t("tutorial.opt3Always", appLanguage)}</span>
                  </div>
                </div>
              </div>

              {/* Option 4: Conversational AI Assistant */}
              <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-blue-500" />
                  <span className="font-bold text-sm text-foreground">{t("tutorial.opt4Title", appLanguage)}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("tutorial.opt4Meaning", appLanguage)}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("tutorial.opt4Desc", appLanguage)}
                </p>
              </div>

              {/* Option 5: AI Write Privileges */}
              <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Zap className="h-4 w-4 text-amber-500" />
                    <span className="font-bold text-sm text-foreground">{t("tutorial.opt5Title", appLanguage)}</span>
                  </div>
                  <Badge variant="outline" className="text-[10px]">Safety Controlled</Badge>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("tutorial.opt5Meaning", appLanguage)}
                </p>
                <div className="grid sm:grid-cols-2 gap-2 text-xs pt-1">
                  <div className="p-2.5 rounded-lg bg-card border border-border/50">
                    <span className="font-bold text-foreground flex items-center gap-1 mb-0.5">
                      <Lock className="h-3.5 w-3.5 text-muted-foreground" /> {t("tutorial.opt5ReadOnly", appLanguage)}
                    </span>
                    <span className="text-muted-foreground">{t("tutorial.opt5ReadOnlyDesc", appLanguage)}</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
                    <span className="font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1 mb-0.5">
                      <Zap className="h-3.5 w-3.5" /> {t("tutorial.opt5Write", appLanguage)}
                    </span>
                    <span className="text-muted-foreground">{t("tutorial.opt5WriteDesc", appLanguage)}</span>
                  </div>
                </div>
              </div>

              {/* Option 6: Voice Assistant & Style */}
              <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
                <div className="flex items-center gap-2">
                  <Volume2 className="h-4 w-4 text-rose-500" />
                  <span className="font-bold text-sm text-foreground">{t("tutorial.opt6Title", appLanguage)}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("tutorial.opt6Meaning", appLanguage)}
                </p>
              </div>

              {/* Option 7: Predictive Analytics */}
              <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-emerald-500" />
                  <span className="font-bold text-sm text-foreground">{t("tutorial.opt7Title", appLanguage)}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("tutorial.opt7Meaning", appLanguage)}
                </p>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ─────────────────────────────────────────────────────────────
            TAB 4: STEP-BY-STEP SETUP GUIDE
           ───────────────────────────────────────────────────────────── */}
        <TabsContent value="step-by-step" className="space-y-6 focus-visible:outline-none">
          <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-6">
            <div>
              <h3 className="text-lg font-bold text-foreground">{t("tutorial.stepsTitle", appLanguage)}</h3>
              <p className="text-xs text-muted-foreground">{t("tutorial.stepsSub", appLanguage)}</p>
            </div>

            <div className="space-y-4">
              <div className="flex items-start gap-4 p-4 rounded-xl border border-border bg-muted/20">
                <div className="h-8 w-8 rounded-full bg-primary text-primary-foreground font-bold flex items-center justify-center shrink-0">
                  1
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-foreground">{t("tutorial.step1Title", appLanguage)}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("tutorial.step1Desc", appLanguage)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-4 rounded-xl border border-border bg-muted/20">
                <div className="h-8 w-8 rounded-full bg-primary text-primary-foreground font-bold flex items-center justify-center shrink-0">
                  2
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-foreground">{t("tutorial.step2Title", appLanguage)}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("tutorial.step2Desc", appLanguage)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4 p-4 rounded-xl border border-border bg-muted/20">
                <div className="h-8 w-8 rounded-full bg-primary text-primary-foreground font-bold flex items-center justify-center shrink-0">
                  3
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-foreground">{t("tutorial.step3Title", appLanguage)}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("tutorial.step3Desc", appLanguage)}
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-4 text-center">
              <Button
                size="lg"
                onClick={() => navigate({ to: "/settings", search: { tab: "ai" } as any })}
                className="font-bold gap-2 shadow-lg"
              >
                <Sliders className="h-4 w-4" /> {t("tutorial.openSettingsNow", appLanguage)} <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
